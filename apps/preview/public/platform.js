// Browser-owned save action; the session cookie stays in the browser.
const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function createBrowserSaveAdapter(document) {
  const probe = document.createElement('a');
  const preferred = 'download' in probe;
  return Object.freeze({
    capabilities: Object.freeze({
      platform: 'web',
      save: preferred ? 'browser-download' : 'server-attachment',
      nativeBackgroundTransfer: false,
      offlineDownload: false,
    }),
    configureLink(link, jobId) {
      if (typeof jobId !== 'string' || !JOB_ID.test(jobId)) throw new Error('Invalid download job');
      link.href = `/preview-api/assets/${jobId}`;
      link.rel = 'noopener noreferrer';
      if (preferred) link.download = `udm-${jobId}.mp4`;
      return link;
    },
  });
}
