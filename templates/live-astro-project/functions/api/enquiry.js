// The form's address, /api/enquiry, on Cloudflare Pages. The work is in src/launch/enquiry.mjs.
import { enquiry } from '../../src/launch/enquiry.mjs';

export const onRequest = ({ request, env }) => enquiry(request, { key: env.RESEND_API_KEY, who: request.headers.get('cf-connecting-ip') || '' });
