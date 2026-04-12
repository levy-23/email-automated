import { describe, it, expect } from 'vitest';
import { decodePubSubMessage } from '../gmailHistory.js';

describe('decodePubSubMessage', () => {
  it('decodes a valid base64 Pub/Sub message', () => {
    const payload = { emailAddress: 'user@example.com', historyId: '12345' };
    const data = Buffer.from(JSON.stringify(payload)).toString('base64');

    const result = decodePubSubMessage(data);

    expect(result.emailAddress).toBe('user@example.com');
    expect(result.historyId).toBe('12345');
  });

  it('handles base64url encoding', () => {
    const payload = { emailAddress: 'test+tag@example.com', historyId: '99999' };
    const data = Buffer.from(JSON.stringify(payload)).toString('base64url');

    const result = decodePubSubMessage(data);

    expect(result.emailAddress).toBe('test+tag@example.com');
    expect(result.historyId).toBe('99999');
  });

  it('throws on invalid base64 data', () => {
    expect(() => decodePubSubMessage('not-valid-json-after-decode!!!')).toThrow();
  });

  it('preserves numeric historyId as string', () => {
    const payload = { emailAddress: 'a@b.com', historyId: '100' };
    const data = Buffer.from(JSON.stringify(payload)).toString('base64');

    const result = decodePubSubMessage(data);

    expect(typeof result.historyId).toBe('string');
    expect(result.historyId).toBe('100');
  });
});
