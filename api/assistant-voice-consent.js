import { hasActiveSubscription, PaymentError } from '../server/payment-core.js';
import { getFirebaseAdmin, requireVerifiedUser } from '../server/firebase-admin.js';
import { readRequestBody, sendApiError } from '../server/http.js';
import {
  AI_VOICE_DISCLOSURE_VERSION,
  getAIVoiceAvailability,
  isCurrentAIVoiceConsent,
  readAIVoiceConsent,
  writeAIVoiceConsent,
} from '../server/assistant-service.js';

export function createAssistantVoiceConsentHandler({
  getAdmin = getFirebaseAdmin,
  verifyUser = requireVerifiedUser,
  env = process.env,
} = {}) {
  return async function assistantVoiceConsentHandler(req, res) {
    if (!['GET', 'POST'].includes(req.method)) {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ error: 'Method not allowed.' });
    }

    try {
      const user = await verifyUser(req);
      const { db } = getAdmin();
      const customer = db.collection('customers').doc(user.uid);

      if (req.method === 'GET') {
        const [consent, subscription] = await Promise.all([
          readAIVoiceConsent(db, user.uid),
          customer.collection('subscriptions').doc('current').get(),
        ]);

        const availability = getAIVoiceAvailability(env);
        const subscriptionActive = subscription.exists &&
          hasActiveSubscription(subscription.data());

        return res.status(200).json({
          available: availability.available && subscriptionActive,
          consented: isCurrentAIVoiceConsent(consent),
          disclosureVersion: AI_VOICE_DISCLOSURE_VERSION,
        });
      }

      const body = readRequestBody(req);

      if (body.action === 'withdraw' && Object.keys(body).length === 1) {
        await writeAIVoiceConsent(db, user.uid, 'withdraw');
        return res.status(200).json({ consented: false });
      }

      if (body.action === 'accept') {
        if (
          Object.keys(body).some(
            (key) => !['action', 'disclosureVersion'].includes(key)
          ) ||
          body.disclosureVersion !== AI_VOICE_DISCLOSURE_VERSION
        ) {
          throw new PaymentError(400, 'Review and accept the current voice disclosure.');
        }

        const subscription = await customer
          .collection('subscriptions')
          .doc('current')
          .get();

        if (
          !subscription.exists ||
          !hasActiveSubscription(subscription.data())
        ) {
          throw new PaymentError(
            403,
            'An active verified PayChase subscription is required.'
          );
        }

        if (!getAIVoiceAvailability(env).available) {
          throw new PaymentError(503, 'PayChase AI voice is not currently available.');
        }

        await writeAIVoiceConsent(db, user.uid, 'accept');

        return res.status(200).json({
          consented: true,
          disclosureVersion: AI_VOICE_DISCLOSURE_VERSION,
        });
      }

      throw new PaymentError(400, 'Choose a valid consent action.');
    } catch (error) {
      return sendApiError(res, error, 'PayChase AI voice consent');
    }
  };
}

export default createAssistantVoiceConsentHandler();
