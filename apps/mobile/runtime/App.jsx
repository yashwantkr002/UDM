import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Button,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { fetch as nativeFetch } from 'expo/fetch';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { createNativeClient } from './generated/client.mjs';

const client = createNativeClient({ fetchImpl: nativeFetch, uuid: randomUUID });

async function exportAsset(id, signal, onProgress) {
  if (!(await isAvailableAsync())) throw new Error('SHARE_UNAVAILABLE');
  const root = new Directory(Paths.cache, 'udm-verified-exports');
  root.create({ idempotent: true });
  const directory = new Directory(root, randomUUID());
  directory.create();
  let verified = false;
  const file = new File(directory, `udm-${id}.mp4`);
  try {
    const digest = sha256.create();
    await client.deliver(id, {
      maxBytes: 32 * 1024 * 1024,
      signal,
      onProgress,
      hash: { update: (chunk) => digest.update(chunk), hex: () => bytesToHex(digest.digest()) },
      async openSink() {
        file.create({ overwrite: false });
        const handle = file.open();
        let closed = false;
        const close = () => {
          if (!closed) {
            handle.close();
            closed = true;
          }
        };
        return {
          write: (chunk) => handle.writeBytes(chunk),
          commit: close,
          abort() {
            try {
              close();
            } finally {
              if (file.exists) file.delete();
            }
          },
        };
      },
    });
    verified = true;
    if (signal.aborted) throw new Error('CANCELLED');
    await shareAsync(file.uri, {
      mimeType: 'video/mp4',
      UTI: 'public.mpeg-4',
      dialogTitle: 'Export verified video',
    });
  } finally {
    // Share targets may read asynchronously. Retain verified export in the app cache;
    // the user can clear it explicitly or the OS can evict it. Failed partials are removed.
    if (!verified && directory.exists) directory.delete();
  }
}

export default function App() {
  const [paired, setPaired] = useState(false);
  const [code, setCode] = useState('');
  const [url, setUrl] = useState('');
  const [jobs, setJobs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState('');
  const transfer = useRef(null);
  async function perform(action) {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch {
      setMessage('Operation failed. Check pairing, service policy and available storage.');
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
        const result = await client.list();
        if (active) setJobs(result);
      } catch {
        if (active) setMessage('Local service or pairing unavailable.');
      } finally {
        running = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 2500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [paired]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') transfer.current?.abort();
    });
    return () => {
      listener.remove();
      transfer.current?.abort();
    };
  }, []);
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.brand}>UDM</Text>
        <Text style={styles.heading}>Download manager</Text>
        <Text style={styles.caption}>Local preview · foreground transfers up to 32 MiB</Text>
        {!paired ? (
          <View style={styles.card}>
            <Text style={styles.title}>Connect to your local service</Text>
            <TextInput
              style={styles.input}
              placeholder="One-time pairing code"
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              value={code}
              onChangeText={setCode}
            />
            <Button
              title="Connect"
              disabled={busy}
              onPress={() =>
                perform(async () => {
                  await client.pair(code);
                  setCode('');
                  setPaired(true);
                })
              }
            />
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.title}>Media URL</Text>
              <TextInput
                style={styles.input}
                placeholder="https://..."
                value={url}
                onChangeText={setUrl}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
              <Button
                title="Inspect"
                disabled={busy}
                onPress={() => perform(() => client.inspect(url))}
              />
              <Button
                title="Use included sample"
                disabled={busy}
                onPress={() => setUrl('https://demo.udm.example/watch/sample')}
              />
            </View>
            <Text style={styles.title}>Jobs</Text>
            {jobs.map((job) => (
              <View style={styles.card} key={job.id}>
                <Text style={styles.title}>{job.inspection?.title ?? job.label ?? job.type}</Text>
                <Text style={styles.caption}>{job.status}</Text>
                {job.inspection?.options.map((option) => (
                  <Button
                    key={option.id}
                    title={option.label}
                    disabled={busy}
                    onPress={() => perform(() => client.download(job.id, option.id))}
                  />
                ))}
                {job.asset && job.status === 'completed' && (
                  <Button
                    title="Export verified MP4"
                    disabled={busy}
                    onPress={() =>
                      perform(async () => {
                        const controller = new AbortController();
                        transfer.current = controller;
                        try {
                          await exportAsset(job.id, controller.signal, (n, total) =>
                            setProgress(`${Math.floor((n * 100) / total)}%`),
                          );
                          setMessage('Verified export opened in the system share sheet.');
                        } finally {
                          transfer.current = null;
                          setProgress('');
                        }
                      })
                    }
                  />
                )}
                {['queued', 'running', 'paused', 'waiting'].includes(job.status) && (
                  <Button
                    title="Cancel job"
                    disabled={busy}
                    onPress={() => perform(() => client.control(job.id, 'cancel', job.version))}
                  />
                )}
                {job.type === 'download' &&
                  ['running', 'queued', 'paused'].includes(job.status) && (
                    <Button
                      title={job.status === 'paused' ? 'Resume' : 'Pause'}
                      disabled={busy}
                      onPress={() =>
                        perform(() =>
                          client.control(
                            job.id,
                            job.status === 'paused' ? 'resume' : 'pause',
                            job.version,
                          ),
                        )
                      }
                    />
                  )}
              </View>
            ))}
            <Button
              title="Cancel device transfer"
              disabled={!busy}
              onPress={() => transfer.current?.abort()}
            />
            <Button
              title="Clear exported cache"
              disabled={busy}
              onPress={() =>
                perform(async () => {
                  const root = new Directory(Paths.cache, 'udm-verified-exports');
                  if (root.exists) root.delete();
                  setMessage('Export cache cleared.');
                })
              }
            />
            <Button
              title="Disconnect"
              disabled={busy}
              onPress={() =>
                perform(async () => {
                  try {
                    await client.logout();
                  } finally {
                    setPaired(false);
                    setJobs([]);
                  }
                })
              }
            />
          </>
        )}
        {busy && <ActivityIndicator />}
        <Text accessibilityLiveRegion="polite">
          {progress} {message}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f7fb' },
  content: { padding: 24, gap: 16 },
  brand: { fontSize: 24, color: '#1957bf', fontWeight: '700' },
  heading: { fontSize: 30, color: '#17233b', fontWeight: '700' },
  title: { fontSize: 18, color: '#17233b', fontWeight: '600' },
  caption: { color: '#53647b' },
  card: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#dce3ee',
    gap: 10,
  },
  input: { padding: 12, color: '#17233b', borderWidth: 1, borderColor: '#a7b5c9', borderRadius: 8 },
});
