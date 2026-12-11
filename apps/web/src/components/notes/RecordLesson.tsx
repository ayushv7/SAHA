import { useCallback, useId, useState } from 'react';
import { Link } from 'react-router';
import { Mic, Square } from 'lucide-react';
import { useMicrophone, type UploadChunk } from '@saha/ui/microphone';
import { api, errorMessage } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useAnnouncer } from '../../stores/announcer';
import { ErrorState, Loading } from '../Status';

/**
 * "Record this lesson": push to start and stop, transcribed by the school server's Whisper and
 * kept private to this device. Never listens in the background; stopping releases the microphone.
 */
export function RecordLesson() {
  const id = useId();
  const options = useAsync((signal) => api.recordingOptions(signal), 'recording-options');
  const announce = useAnnouncer((s) => s.announce);
  const [recordingId, setRecordingId] = useState<number | null>(null);
  const [lines, setLines] = useState(0);
  const [notes, setNotes] = useState<'idle' | 'working' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  const upload = useCallback<UploadChunk>(
    async (blob, { filename }) => {
      if (recordingId === null) return { lines: [] };
      const added = await api.recordingAudio(recordingId, blob, filename);
      setLines((n) => n + added.length);
      return { lines: added };
    },
    [recordingId],
  );
  const mic = useMicrophone(upload, false);
  const recording = mic.state === 'recording' || mic.state === 'requesting';

  if (options.state.status === 'loading') return <Loading label="Checking recording…" />;
  if (options.state.status === 'error')
    return (
      <ErrorState
        title="Could not check whether recording is allowed."
        error={options.state.error}
        onRetry={options.reload}
      />
    );
  const { allowed, whisper, notes: canNote } = options.state.data;
  if (!allowed || !whisper) {
    return (
      <section aria-labelledby={`${id}-rec`}>
        <h2 id={`${id}-rec`}>Record this lesson</h2>
        <p>
          {allowed
            ? 'Recording needs local speech recognition on the school server, which is not set up.'
            : 'Your teacher has turned off recording.'}
        </p>
      </section>
    );
  }

  const start = async () => {
    setError(null);
    try {
      const rec = await api.startRecording();
      setRecordingId(rec.id);
      setLines(0);
      setNotes('idle');
      // The first chunk is sent seconds later, after the new id has rendered into `upload`.
      await mic.start();
      announce('Recording started.');
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };
  const stop = async () => {
    await mic.stop();
    announce('Recording stopped.');
  };
  const makeNotes = async () => {
    if (recordingId === null) return;
    setNotes('working');
    try {
      await api.recordingNotes(recordingId);
      setNotes('done');
      announce('Notes are ready.');
    } catch (cause) {
      setNotes('idle');
      setError(errorMessage(cause));
    }
  };

  return (
    <section aria-labelledby={`${id}-rec`} className="record-lesson">
      <h2 id={`${id}-rec`}>Record this lesson</h2>
      <p>
        <strong>Ask your teacher before recording.</strong> The school server turns speech into
        text; the sound itself is not kept. Only this device can see the transcript.
      </p>
      {recording ? (
        <>
          <p className="record-lesson__live" role="status">
            <span aria-hidden="true">●</span> Recording · {lines} line(s) so far
          </p>
          <button type="button" className="button" onClick={() => void stop()}>
            <Square size={18} aria-hidden="true" /> Stop recording
          </button>
        </>
      ) : (
        <button
          type="button"
          className="button"
          onClick={() => void start()}
          disabled={!mic.supported}
        >
          <Mic size={18} aria-hidden="true" /> Start recording
        </button>
      )}
      {!mic.supported && (
        <p className="field__hint">This browser cannot use the microphone on this connection.</p>
      )}
      {(error ?? mic.error) && (
        <p className="field__error" role="alert">
          {error ?? mic.error}
        </p>
      )}
      {!recording && recordingId !== null && lines > 0 && (
        <p>
          <Link to={`/learn/${recordingId}`}>Open the transcript</Link>
          {canNote && notes !== 'done' && (
            <>
              {' '}
              <button
                type="button"
                className="button button--secondary"
                disabled={notes === 'working'}
                onClick={() => void makeNotes()}
              >
                {notes === 'working' ? 'Making notes…' : 'Make notes with the local AI'}
              </button>
            </>
          )}
          {notes === 'done' && ' · Notes are ready on the transcript page.'}
        </p>
      )}
    </section>
  );
}
