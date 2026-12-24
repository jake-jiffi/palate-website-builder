// An invented business, for the runtime tests. fixtures/live-dist is this page built by the starter:
// init a project, copy site.ts to src/ and index.astro to src/pages/, npm ci, npm run build.
export const site = {
  name: 'Harbour Drain Co',
  url: 'https://www.harbourdrainco.example',
  description: 'Blocked drains cleared the same day in Newcastle.',
  summary: 'Harbour Drain Co clears blocked drains in Newcastle, seven days a week.',
  business: {
    type: 'Plumber', telephone: '02 5550 0142', email: '',
    address: { street: '', suburb: 'Newcastle', state: 'NSW', postcode: '', country: 'AU' },
    areas: ['Newcastle'], hours: [] as string[], prices: [] as string[], profiles: [] as string[],
  },
  measurement: { ga4Id: '', metaPixelId: '', gtmId: '' },
};
