import { describe, expect, it } from 'vitest';
import type { TranscriptLine } from '@saha/shared';
import {
  captionReducer,
  captionSocketUrl,
  initialCaptionState,
  joinUrl,
  parseCaptionMessage,
  reconnectDelay,
} from './captions';

const line = (seq: number, text = `line ${seq}`): TranscriptLine => ({
  seq,
  text,
  offset_ms: seq * 1000,
});

describe('captionReducer', () => {
  it('replaces lines on hello so reconnects do not duplicate', () => {
    const withLines = { ...initialCaptionState, lines: [line(1), line(2)], partial: 'half' };
    const next = captionReducer(withLines, {
      type: 'hello',
      session_id: 1,
      status: 'live',
      lines: [line(1), line(2), line(3)],
    });
    expect(next).toEqual({ connection: 'live', lines: [line(1), line(2), line(3)], partial: '' });
  });

  it('shows partials, then commits the final line and clears the partial', () => {
    let state = captionReducer(initialCaptionState, { type: 'partial', text: 'Ohm’s law' });
    expect(state.partial).toBe('Ohm’s law');
    state = captionReducer(state, { type: 'final', line: line(1, 'Ohm’s law says V = IR.') });
    expect(state.partial).toBe('');
    expect(state.lines.map((l) => l.text)).toEqual(['Ohm’s law says V = IR.']);
  });

  it('ignores a final line it already has', () => {
    const state = { ...initialCaptionState, lines: [line(1), line(2)] };
    expect(captionReducer(state, { type: 'final', line: line(2) }).lines).toHaveLength(2);
  });

  it('stays ended after the socket closes', () => {
    const ended = captionReducer(initialCaptionState, { type: 'end' });
    expect(captionReducer(ended, { type: 'disconnected' }).connection).toBe('ended');
    expect(captionReducer(ended, { type: 'connecting' }).connection).toBe('ended');
  });

  it('marks the connection as reconnecting when a live socket drops', () => {
    const live = { ...initialCaptionState, connection: 'live' as const };
    expect(captionReducer(live, { type: 'disconnected' }).connection).toBe('reconnecting');
  });
});

describe('parseCaptionMessage', () => {
  it('accepts well-formed messages', () => {
    expect(parseCaptionMessage('{"type":"partial","text":"hi"}')).toEqual({
      type: 'partial',
      text: 'hi',
    });
    expect(parseCaptionMessage(JSON.stringify({ type: 'final', line: line(4) }))).toEqual({
      type: 'final',
      line: line(4),
    });
    expect(parseCaptionMessage('{"type":"end"}')).toEqual({ type: 'end' });
  });

  it('rejects malformed payloads', () => {
    expect(parseCaptionMessage('not json')).toBeNull();
    expect(parseCaptionMessage('{"type":"final","line":{"seq":"1"}}')).toBeNull();
    expect(
      parseCaptionMessage('{"type":"hello","session_id":1,"status":"paused","lines":[]}'),
    ).toBeNull();
    expect(parseCaptionMessage('{"type":"mystery"}')).toBeNull();
  });
});

describe('connection helpers', () => {
  it('backs off exponentially up to 8 seconds', () => {
    expect([0, 1, 2, 3, 4, 10].map(reconnectDelay)).toEqual([500, 1000, 2000, 4000, 8000, 8000]);
  });

  it('builds socket and join URLs', () => {
    expect(captionSocketUrl(7, { protocol: 'https:', host: 'saha.local' })).toBe(
      'wss://saha.local/ws/sessions/7',
    );
    expect(joinUrl(7, '192.168.1.20', { protocol: 'http:', port: '5173' })).toBe(
      'http://192.168.1.20:5173/student/live/7',
    );
    expect(joinUrl(7, '192.168.1.20', { protocol: 'http:', port: '' })).toBe(
      'http://192.168.1.20/student/live/7',
    );
  });
});
