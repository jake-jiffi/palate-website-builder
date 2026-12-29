// The form's address, /api/enquiry, on Vercel. The work is in src/launch/enquiry.mjs.
import { enquiry } from '../src/launch/enquiry.mjs';

const answer = request => enquiry(request, { key: process.env.RESEND_API_KEY, who: request.headers.get('x-real-ip') || '', preview: process.env.VERCEL_ENV === 'preview' });
export { answer as GET, answer as POST };
