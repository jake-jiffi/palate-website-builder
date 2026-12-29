// The form's address, /api/enquiry, on Netlify. The work is in src/launch/enquiry.mjs.
import { enquiry } from '../../src/launch/enquiry.mjs';

export default (request, context) => enquiry(request, { key: process.env.RESEND_API_KEY, who: context.ip, preview: process.env.CONTEXT ? process.env.CONTEXT !== 'production' : false });
// Netlify counts too, across every copy of this. The page asks once a visit whether it's connected, so there's room for that.
export const config = { path: '/api/enquiry', rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
