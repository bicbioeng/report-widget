/**
 * "Describe it by voice" — record, and the transcript goes into the "What
 * happened?" field through session.addTranscript. With config.liveCaptions
 * (the default) the browser's speech recognition also runs while recording;
 * with it off, only the transport's transcription is used, and a recording
 * that gave no words can be sent again or downloaded.
 */
import React, { useEffect, useRef } from 'react';
import { Button, Typography, Alert } from 'antd';
import { AudioOutlined, StopOutlined, DeleteOutlined, LoadingOutlined, ReloadOutlined, DownloadOutlined } from '@ant-design/icons';
import { useMediaRecorder, formatMs, supportsRecording, supportsSpeech, extensionFor } from './recorders';
import { useReportConfig } from './ReportProvider';
import { voiceNote, voiceHint } from './reportForm';

const { Text } = Typography;

function download({ blob, filename }) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// session (from FeedbackModal) hands out recording ids, writes text into the
// field and keeps the "Transcribing…" / note state, so all of it outlives this panel.
export default function VoicePanel({ open = true, value, onChange, session, transcriptionAvailable }) {
  const { transport, liveCaptions } = useReportConfig();
  const rec = useMediaRecorder({ kind: 'audio', captions: liveCaptions, maxMs: 5 * 60 * 1000 });
  const { transcribing, note } = session.status;
  const setNote = (n) => session.setStatus((s) => ({ ...s, note: n }));

  // Only the current recording may write: a new one, a delete or closing the
  // form (session cleared) drops late results.
  const recordingId = useRef(null);
  const start = () => { recordingId.current = session.next(); session.setStatus({ transcribing: null, note: null }); rec.start(); };
  const remove = () => { session.next(); session.setStatus({ transcribing: null, note: null }); onChange(null); };

  // Closing the form stops the microphone; the recording it leaves is dropped below.
  useEffect(() => {
    if (open) return;
    if (rec.status === 'recording') rec.stop();
    else if (rec.status === 'idle') rec.reset();
  }, [open, rec.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // A finished recording → attach, captions into the field, then transcribe.
  useEffect(() => {
    if (!rec.result) return;
    const id = recordingId.current;
    if (!open || id === null || !session.isCurrent(id)) { rec.reset(); return; }
    const { blob, mimeType, durationMs, captions } = rec.result;
    const filename = `voice-note.${extensionFor(mimeType)}`;
    const added = Boolean(captions) && session.addTranscript(id, captions);
    onChange({ blob, mimeType, durationMs, filename, transcript: added ? captions : '', transcriptSource: added ? 'browser' : null });
    rec.reset();
    transcribe(id, { blob, filename, captions });
  }, [rec.result]); // eslint-disable-line react-hooks/exhaustive-deps

  const transcribe = async (id, { blob, filename, captions }) => {
    session.setStatus({ transcribing: id, note: null });
    try {
      const out = await transport.transcribeAudio(blob, { filename });
      if (!session.isCurrent(id)) return;
      if (!out.unavailable && out.text && session.addTranscript(id, out.text)) {
        onChange((prev) => ({ ...(prev || {}), transcript: out.text, transcriptSource: out.provider }));
      }
      setNote(voiceNote({ liveCaptions, captions, out }));
    } catch (error) {
      if (!session.isCurrent(id)) return;
      setNote(voiceNote({ liveCaptions, captions, error }));
    } finally {
      // An older request finishing must not clear the indicator of a newer one.
      session.setStatus((s) => (s.transcribing === id ? { ...s, transcribing: null } : s));
    }
  };
  // The same recording once more, under a new id so a late first answer is dropped.
  const retry = () => transcribe(session.next(), value);

  if (!supportsRecording()) {
    return <Text type="secondary" style={{ fontSize: 12.5 }}>Voice notes need a browser with microphone recording.</Text>;
  }

  const recording = rec.status === 'recording';
  const added = Boolean(value?.transcript) && !recording;

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="kf-voice">
        {recording ? (
          <Button danger icon={<StopOutlined />} onClick={rec.stop}>Stop {formatMs(rec.elapsedMs)}</Button>
        ) : (
          // Not disabled while transcribing: disabling the focused button drops focus to <body>.
          // Recording again is safe — the session drops the older transcript.
          <Button icon={<AudioOutlined />} loading={rec.status === 'requesting'} onClick={start}>
            {value ? 'Record again' : 'Describe it by voice'}
          </Button>
        )}
        {recording && <div className="kf-level"><i style={{ width: `${Math.round(rec.level * 100)}%` }} /></div>}
        {recording && !liveCaptions && <Text type="secondary" style={{ fontSize: 12 }}>Recording…</Text>}
        {!recording && value && (
          <>
            <Text type="secondary" style={{ fontSize: 12 }}>{value.filename} · {formatMs(value.durationMs || 0)}</Text>
            <Button size="small" type="text" icon={<DeleteOutlined />} onClick={remove} aria-label="Remove voice note" />
          </>
        )}
        {transcribing && <Text type="secondary" style={{ fontSize: 12 }}><LoadingOutlined /> Transcribing…</Text>}
      </div>
      {recording && liveCaptions && (
        <div className="kf-caption">
          {rec.liveCaption || (supportsSpeech() ? 'Listening…' : 'Recording (live captions are not available in this browser).')}
        </div>
      )}
      {!recording && !value && (
        <Text type="secondary" style={{ fontSize: 12 }}>
          {voiceHint({ liveCaptions, available: transcriptionAvailable, speech: supportsSpeech() })}
        </Text>
      )}
      {rec.error && <Alert type="warning" showIcon message={rec.error} style={{ borderRadius: 8 }} />}
      {note && (
        <Alert
          type={liveCaptions ? 'info' : 'warning'}
          showIcon
          style={{ borderRadius: 8 }}
          message={liveCaptions ? note : (
            <>
              {note}
              {/* "Record again" is the button above. */}
              {value && !recording && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  <Button size="small" icon={<ReloadOutlined />} onClick={retry}>Try again</Button>
                  <Button size="small" icon={<DownloadOutlined />} onClick={() => download(value)}>Download recording</Button>
                </div>
              )}
            </>
          )}
        />
      )}
      {/* Always rendered so screen readers announce the line once it appears; no gap while empty. */}
      <div aria-live="polite" style={added ? undefined : { marginTop: -8 }}>
        {added && (
          <Text type="secondary" style={{ fontSize: 12 }}>
            Added to the description above ({value.transcriptSource === 'browser' ? 'browser captions' : `transcribed by ${value.transcriptSource || 'the server'}`}).
          </Text>
        )}
      </div>
    </div>
  );
}
