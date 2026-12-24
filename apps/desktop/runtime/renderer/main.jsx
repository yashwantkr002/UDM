import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

function App() {
  const [paired, setPaired] = useState(false);
  const [code, setCode] = useState('');
  const [url, setUrl] = useState('');
  const [jobs, setJobs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function perform(action) {
    setBusy(true);
    setMessage('');
    try {
      const result = await action();
      if (!result.ok) setMessage(result.error);
      return result;
    } catch {
      setMessage('Local connection failed.');
      return { ok: false };
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!paired) return;
    let active = true,
      running = false;
    async function refresh() {
      if (running) return;
      running = true;
      try {
        const result = await window.udm.list();
        if (active && result.ok) setJobs(result.value);
      } catch {
        if (active) setMessage('Local service unavailable.');
      } finally {
        running = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [paired]);
  return (
    <main>
      <header>
        <strong>UDM</strong>
        <span>Desktop · local preview</span>
      </header>
      <h1>Download manager</h1>
      {!paired ? (
        <section>
          <h2>Connect to your local service</h2>
          <p>Start UDM with native preview enabled, then enter the one-time code.</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const result = await perform(() => window.udm.pair(code));
              if (result.ok) {
                setPaired(true);
                setCode('');
              }
            }}
          >
            <label htmlFor="code">Pairing code</label>
            <input
              id="code"
              type="password"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              required
            />
            <button type="submit" disabled={busy}>
              Connect
            </button>
          </form>
        </section>
      ) : (
        <>
          <section>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void perform(() => window.udm.inspect(url));
              }}
            >
              <label htmlFor="url">Media URL</label>
              <input
                id="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://..."
                required
              />
              <button type="submit" disabled={busy}>
                Inspect
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setUrl('https://demo.udm.example/watch/sample')}
              >
                Use included sample
              </button>
            </form>
          </section>
          <h2>Jobs</h2>
          {jobs.length === 0 && <p>No jobs yet.</p>}
          {jobs.map((job) => (
            <section key={job.id}>
              <div className="row">
                <strong>{job.inspection?.title ?? job.label ?? job.type}</strong>
                <span>{job.status}</span>
              </div>
              {job.error && <p>Job failed. Check the local service policy.</p>}
              {job.inspection?.options.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  disabled={busy}
                  onClick={() => perform(() => window.udm.download(job.id, option.id))}
                >
                  {option.label}
                </button>
              ))}
              {job.asset && job.status === 'completed' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const result = await perform(() => window.udm.save(job.id));
                    if (result.ok && !result.value.canceled) setMessage('Verified file saved.');
                  }}
                >
                  Save to device
                </button>
              )}
              {['queued', 'running', 'paused', 'waiting'].includes(job.status) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => perform(() => window.udm.control(job.id, 'cancel', job.version))}
                >
                  Cancel job
                </button>
              )}
              {job.type === 'download' && ['running', 'queued', 'paused'].includes(job.status) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    perform(() =>
                      window.udm.control(
                        job.id,
                        job.status === 'paused' ? 'resume' : 'pause',
                        job.version,
                      ),
                    )
                  }
                >
                  {job.status === 'paused' ? 'Resume' : 'Pause'}
                </button>
              )}
            </section>
          ))}
          <button type="button" disabled={!busy} onClick={() => window.udm.abortSave()}>
            Cancel device save
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              await perform(() => window.udm.logout());
              setPaired(false);
              setJobs([]);
            }}
          >
            Disconnect
          </button>
        </>
      )}
      <p role="status">{message}</p>
    </main>
  );
}
createRoot(document.getElementById('root')).render(<App />);
